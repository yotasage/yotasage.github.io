// A small SCPI link over a raw TCP socket or a serial (VCP) port, for the probe campaign (PowerShell Add-Type, C# 5).
// Reads are buffered: replies are split at LF, IEEE 488.2 definite blocks are read whole, and a stray CR/LF left
// from the previous reply is skipped. Timeouts return null instead of throwing, so a test can go on.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Ports;
using System.Net.Sockets;
using System.Text;

public class ScpiLink : IDisposable
{
    TcpClient tcp; Socket sock; SerialPort sp;
    byte[] chunk = new byte[1 << 16];
    byte[] pend = new byte[1 << 16]; int pOff, pLen;
    public string Kind;
    public long BytesIn, BytesOut;

    public static ScpiLink Lan(string ip, int port, int connectMs)
    {
        var l = new ScpiLink { Kind = "lan" };
        l.tcp = new TcpClient();
        var ar = l.tcp.BeginConnect(ip, port, null, null);
        if (!ar.AsyncWaitHandle.WaitOne(connectMs)) { l.tcp.Close(); throw new TimeoutException("connect timeout " + ip); }
        l.tcp.EndConnect(ar); l.tcp.NoDelay = true; l.sock = l.tcp.Client;
        return l;
    }

    public static ScpiLink Com(string name)
    {
        var l = new ScpiLink { Kind = "vcp" };
        l.sp = new SerialPort(name, 115200, Parity.None, 8, StopBits.One);
        l.sp.DtrEnable = true; l.sp.RtsEnable = true; l.sp.ReadBufferSize = 1 << 20; l.sp.WriteTimeout = 5000; // an instrument that stops taking data must not hang the caller
        l.sp.Open(); l.sp.DiscardInBuffer();
        return l;
    }

    public void Send(string s)
    {
        var b = Encoding.ASCII.GetBytes(s + "\n"); BytesOut += b.Length;
        if (sock != null) sock.Send(b); else sp.Write(b, 0, b.Length);
    }

    // Reads one chunk into the pending buffer; returns bytes read, 0 on timeout.
    int Fill(int timeoutMs)
    {
        int n = 0;
        if (sock != null)
        {
            if (!sock.Poll(Math.Max(1, timeoutMs) * 1000, SelectMode.SelectRead)) return 0;
            n = sock.Receive(chunk);
            if (n == 0) throw new IOException("connection closed by the instrument");
        }
        else
        {
            sp.ReadTimeout = Math.Max(1, timeoutMs);
            try { n = sp.Read(chunk, 0, chunk.Length); } catch (TimeoutException) { return 0; }
        }
        if (pLen + n > pend.Length - pOff)
        {
            if (pLen + n > pend.Length) { var nb = new byte[Math.Max(pend.Length * 2, pLen + n)]; Buffer.BlockCopy(pend, pOff, nb, 0, pLen); pend = nb; }
            else Buffer.BlockCopy(pend, pOff, pend, 0, pLen);
            pOff = 0;
        }
        Buffer.BlockCopy(chunk, 0, pend, pOff + pLen, n); pLen += n; BytesIn += n;
        return n;
    }

    void SkipEol() { while (pLen > 0 && (pend[pOff] == 10 || pend[pOff] == 13)) { pOff++; pLen--; } }

    public string ReadLine(int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        for (;;)
        {
            SkipEol();
            int i = Array.IndexOf(pend, (byte)10, pOff, pLen);
            if (i >= 0)
            {
                int len = i - pOff; var s = Encoding.ASCII.GetString(pend, pOff, len).TrimEnd('\r');
                pOff = i + 1; pLen -= len + 1; return s;
            }
            long left = timeoutMs - sw.ElapsedMilliseconds;
            if (left <= 0) return null;
            Fill((int)left);
        }
    }

    // Reads a definite-length block (#<n><len><data>); returns the data or null on timeout.
    public byte[] ReadBlock(int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        Func<int, bool> need = k => { while (pLen < k) { long left = timeoutMs - sw.ElapsedMilliseconds; if (left <= 0) return false; Fill((int)left); } return true; };
        for (;;) { SkipEol(); if (pLen > 0) break; if (!need(1)) return null; }
        if (pend[pOff] != (byte)'#') throw new InvalidDataException("not a block: " + Encoding.ASCII.GetString(pend, pOff, Math.Min(pLen, 40)));
        if (!need(2)) return null;
        int nd = pend[pOff + 1] - 48;
        if (nd == 0) throw new InvalidDataException("indefinite block not supported");
        if (!need(2 + nd)) return null;
        int len = int.Parse(Encoding.ASCII.GetString(pend, pOff + 2, nd));
        if (!need(2 + nd + len)) return null;
        var data = new byte[len]; Buffer.BlockCopy(pend, pOff + 2 + nd, data, 0, len);
        pOff += 2 + nd + len; pLen -= 2 + nd + len; SkipEol();
        return data;
    }

    // Reads everything until the link has been quiet for quietMs (or maxMs passed); for replies of unknown framing.
    public byte[] ReadUntilQuiet(int firstMs, int quietMs, int maxMs)
    {
        var sw = Stopwatch.StartNew(); var ms = new MemoryStream();
        int wait = firstMs;
        for (;;)
        {
            if (pLen > 0) { ms.Write(pend, pOff, pLen); pOff = 0; pLen = 0; }
            if (sw.ElapsedMilliseconds > maxMs) break;
            if (Fill(wait) == 0) break;
            wait = quietMs;
        }
        if (pLen > 0) { ms.Write(pend, pOff, pLen); pOff = 0; pLen = 0; }
        return ms.ToArray();
    }

    public int Drain(int quietMs) { return ReadUntilQuiet(quietMs, quietMs, 30000).Length; }

    public void Dispose()
    {
        try { if (tcp != null) tcp.Close(); } catch { }
        try { if (sp != null && sp.IsOpen) sp.Close(); } catch { }
    }
}
