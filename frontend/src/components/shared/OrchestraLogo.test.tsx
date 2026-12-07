import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OrchestraLogo } from './OrchestraLogo';

afterEach(cleanup);

describe('OrchestraLogo', () => {
  it('supports both official assets and accessible alternative text', () => {
    const { rerender } = render(<OrchestraLogo />);
    expect(screen.getByRole('img', { name: 'Orchestra IA' })).toHaveAttribute(
      'src',
      expect.stringContaining('orchestra-logo-orange.webp'),
    );

    rerender(<OrchestraLogo variant="white" alt="Marca Orchestra IA" />);
    expect(screen.getByRole('img', { name: 'Marca Orchestra IA' })).toHaveAttribute(
      'src',
      expect.stringContaining('orchestra-logo-white.webp'),
    );
  });

  it('constrains the compact crop to the requested dimensions', () => {
    render(<OrchestraLogo presentation="compact" width={50} height={28.2} className="brand" />);

    const logo = screen.getByRole('img', { name: 'Orchestra IA' });
    expect(logo).toHaveClass('object-contain');
    expect(logo.parentElement).toHaveClass('brand', 'overflow-hidden');
    expect(logo.parentElement?.style.aspectRatio).toBe('296 / 282');
    expect(Number.parseFloat(logo.parentElement?.style.width ?? '')).toBeCloseTo(29.6);
  });
});
