import { render, screen } from '@testing-library/react'
import { RiskBadge } from './RiskBadge'

describe('RiskBadge', () => {
  it('shows a word, not only a color', () => {
    render(<RiskBadge level="high" />)
    expect(screen.getByText('High risk')).toBeInTheDocument()
  })
  it('stays quiet when on schedule', () => {
    const { container } = render(<RiskBadge level="low" />)
    expect(container.firstChild).toHaveClass('risk-badge--quiet')
  })
})
