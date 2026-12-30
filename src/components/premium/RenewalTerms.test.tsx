import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { RenewalTerms } from './RenewalTerms';

it('states the price, automatic renewal and how to cancel', () => {
  render(<RenewalTerms id="terms" planName="Pro & Co" monthlyPrice={9.5} />);
  expect(screen.getByText(/\$9\.50 every month, renewing automatically until you cancel/)).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute('href', 'mailto:vybesocial.info@gmail.com?subject=Cancel%20my%20Pro%20%26%20Co%20plan');
});

it('shows nothing for a free plan', () => {
  const { container } = render(<RenewalTerms id="terms" planName="Free" monthlyPrice={0} />);
  expect(container).toBeEmptyDOMElement();
});
