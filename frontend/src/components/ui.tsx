import { CircleAlert, LoaderCircle, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ');

const buttonStyles = {
  primary: 'bg-primary text-on-primary hover:bg-primary/90 shadow-sm',
  secondary:
    'bg-surface-lowest text-on-surface border border-outline-variant/70 hover:bg-surface-low',
  success: 'bg-success text-white hover:bg-success/90 shadow-sm',
  danger: 'bg-error text-white hover:bg-error/90 shadow-sm',
  quiet: 'text-primary hover:bg-primary/10',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonStyles;
  size?: 'sm' | 'md';
  busy?: boolean;
}

export function buttonClass(variant: keyof typeof buttonStyles = 'primary', size = 'md') {
  return cx(
    'inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] font-semibold whitespace-nowrap transition-colors duration-120 disabled:cursor-not-allowed disabled:opacity-55',
    size === 'sm' ? 'min-h-8 px-3 py-1.5 text-xs' : 'min-h-10 px-4 py-2.5 text-sm',
    buttonStyles[variant],
  );
}

export function Button({
  variant,
  size,
  busy,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      className={cx(buttonClass(variant, size), className)}
      {...rest}
    >
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cx(
        'border-outline-variant/60 bg-surface-lowest/75 shadow-card rounded-xl border p-5',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-lg font-semibold">{children}</h2>
      {aside && <div className="text-on-surface-variant text-xs">{aside}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  eyebrow,
  subtitle,
  children,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · MedAxis`;
  }, [title]);
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-primary mb-1 text-xs font-semibold">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-[28px]">
          {title}
        </h1>
        {subtitle && <p className="mt-1">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

const controlClass =
  'bg-surface-lowest border-outline-variant placeholder:text-outline aria-invalid:border-error min-h-10 w-full rounded-[10px] border px-3.5 py-2 text-sm';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
}

function Field({
  label,
  hint,
  error,
  id,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold">
        {label}
      </label>
      {children}
      {(error ?? hint) && (
        <p
          id={`${id}-note`}
          className={cx('text-xs', error ? 'text-error' : 'text-on-surface-variant')}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

const describe = (id: string, { hint, error }: Omit<FieldProps, 'label'>) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': (error ?? hint) ? `${id}-note` : undefined,
});

export function Input({
  label,
  hint,
  error,
  className,
  ...rest
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} id={id}>
      <input {...describe(id, { hint, error })} className={cx(controlClass, className)} {...rest} />
    </Field>
  );
}

export function Select({
  label,
  hint,
  error,
  children,
  ...rest
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} id={id}>
      <select {...describe(id, { hint, error })} className={controlClass} {...rest}>
        {children}
      </select>
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...rest
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} id={id}>
      <textarea rows={3} {...describe(id, { hint, error })} className={controlClass} {...rest} />
    </Field>
  );
}

const badgeStyles = {
  neutral: 'bg-surface-container text-on-surface-variant',
  info: 'bg-blue-100 text-blue-900',
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  error: 'bg-error-container text-on-error-container',
};
export type Tone = keyof typeof badgeStyles;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        badgeStyles[tone],
      )}
    >
      {children}
    </span>
  );
}

export function StatTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card>
      <p className="text-on-surface-variant text-xs font-semibold">{label}</p>
      <p className="font-display mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full text-left [&_td]:py-3 [&_td]:pr-4 [&_th]:pr-4">
        <thead className="text-on-surface-variant border-outline-variant/60 border-b text-xs">
          <tr>
            {head.map((title) => (
              <th key={title} scope="col" className="py-2 font-semibold whitespace-nowrap">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-outline-variant/40 divide-y">{children}</tbody>
      </table>
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <p
      className="text-on-surface-variant flex items-center justify-center gap-2 py-10"
      role="status"
    >
      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
      {label}
    </p>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="text-on-surface-variant mt-1">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="bg-error-container text-on-error-container flex items-center gap-2.5 rounded-md px-4 py-3"
    >
      <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{error.message}</span>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Shows the loading, error or loaded state of a query. */
export function QueryView<T>({
  query,
  children,
}: {
  query: { data: T | undefined; error: Error | null; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;
  return <Loading />;
}

/** Uses the browser's dialog, which handles focus, Escape and the backdrop. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="bg-surface-lowest text-on-surface m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl p-6 shadow-xl backdrop:bg-slate-900/40"
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <h2 id={titleId} className="font-display text-xl font-semibold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="hover:bg-surface-low -m-1.5 cursor-pointer rounded-md p-1.5"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
