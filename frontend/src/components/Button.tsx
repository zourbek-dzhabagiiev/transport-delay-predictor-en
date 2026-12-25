import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost'; loading?: boolean }

/** type="button" by default, so forms are not submitted by accident. */
export function Button({ variant = 'secondary', loading = false, className = '', children, disabled, ...rest }: Props) {
  return (
    <button type="button" className={`btn btn--${variant} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {children}
    </button>
  )
}
