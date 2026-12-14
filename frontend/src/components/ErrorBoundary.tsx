import { Component, type ReactNode } from 'react'
import { Button } from './Button'

interface Props {
  message: string
  children: ReactNode
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="map map--failed" role="alert">
        <p className="caption">{this.props.message}</p>
        <Button onClick={() => this.setState({ failed: false })}>Повторить</Button>
      </div>
    )
  }
}
