import '../../lib/ui/i18nRegister/examples';

export interface ExampleCardItem<Id extends string = string> {
  id: Id;
  tag: string;
  code: string;
  title: string;
  description: string;
  actionLabel?: string;
}

export interface ExamplesGalleryProps<Id extends string = string> {
  title: string;
  subtitle: string;
  items: readonly ExampleCardItem<Id>[];
  defaultActionLabel: string;
  loadingLabel?: string;
  loadingId?: Id | null;
  error?: string | null;
  padded?: boolean;
  onSelect: (id: Id) => void;
}

export default function ExamplesGallery<Id extends string = string>({
  title,
  subtitle,
  items,
  defaultActionLabel,
  loadingLabel,
  loadingId = null,
  error = null,
  padded = false,
  onSelect,
}: ExamplesGalleryProps<Id>) {
  const isAnyLoading = loadingId !== null;

  return (
    <div
      className={['ds-ui-examplesContainer', padded ? 'ds-ui-examplesPadded' : '']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="ds-ui-examplesHeader">
        <h2 className="ds-ui-examplesTitle">{title}</h2>
        <p className="ds-ui-examplesLead">{subtitle}</p>
        {error && (
          <p className="ds-ui-examplesError" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="ds-ui-examplesGrid">
        {items.map((item) => {
          const isLoading = loadingId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="ds-ui-exampleCard"
              disabled={isAnyLoading}
              aria-busy={isLoading || undefined}
              onClick={() => onSelect(item.id)}
            >
              <div className="ds-ui-exampleCardTop">
                <span className="ds-ui-exampleTag">{item.tag}</span>
                <span className="ds-ui-exampleCode">{item.code}</span>
              </div>
              <h3 className="ds-ui-exampleTitle">{item.title}</h3>
              <p className="ds-ui-exampleDesc">{item.description}</p>
              <span className="ds-ui-exampleAction">
                {isLoading && loadingLabel ? loadingLabel : (item.actionLabel ?? defaultActionLabel)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
