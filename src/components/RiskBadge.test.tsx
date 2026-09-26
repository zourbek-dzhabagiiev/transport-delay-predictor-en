import { render, screen } from '@testing-library/react'
import { RiskBadge } from './RiskBadge'

describe('RiskBadge', () => {
  it('показывает слово, а не только цвет', () => {
    render(<RiskBadge level="high" />)
    expect(screen.getByText('Высокий риск')).toBeInTheDocument()
  })
  it('в норме плашки нет (тихий вариант)', () => {
    const { container } = render(<RiskBadge level="low" />)
    expect(container.firstChild).toHaveClass('risk-badge--quiet')
  })
})
