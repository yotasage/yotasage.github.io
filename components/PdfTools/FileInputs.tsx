// The file picker button and drop area of the PDF tools, also used by pages outside them (text case, Base64 image,
// 3D viewer). Kept apart from ToolPage.tsx so those pages do not load the PDF tools' words and tool list (P5b).
import React from 'react';

import styles from '../../styles/PdfTools.module.css';

export function FilePickerButton({
  accept,
  multiple = true,
  onFiles,
  className,
  children,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className ?? styles.button} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className={styles.visuallyHidden}
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

// Accepts files dragged in from the desktop. Reordering cards inside the page does not carry files and is ignored.
// Pages outside the PDF tools pass their own overClassName for the highlight while files are dragged over.
export function DropTarget({
  onFiles,
  className,
  overClassName = styles.dropOver,
  children,
}: {
  onFiles: (files: File[]) => void;
  className: string;
  overClassName?: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = React.useState(false);
  const depth = React.useRef(0);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  return (
    <div
      className={[className, over ? overClassName : ''].filter(Boolean).join(' ')}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return;
        depth.current -= 1;
        if (depth.current <= 0) setOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {children}
    </div>
  );
}
