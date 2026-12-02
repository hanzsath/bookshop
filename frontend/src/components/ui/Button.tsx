import { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
type Size = 'sm' | 'md';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export default function Button({ variant = 'primary', size = 'md', className = '', ...rest }: Props) {
  const cls = [
    `btn-${variant}`,
    size === 'sm' ? 'btn-sm' : '',
    className,
  ].join(' ');
  return <button className={cls} {...rest} />;
}
