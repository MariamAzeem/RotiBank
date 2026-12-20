import { Component } from 'react';

// Stops one broken screen from blanking the whole app.
export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.error('UI error:', err); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth-wrap">
        <div className="auth-card card stack center">
          <div style={{ fontSize: '3rem' }}>😕</div>
          <h2>Something went wrong on this screen</h2>
          <p className="muted">Please go back or reload. The rest of the app is fine.</p>
          <button className="btn block" onClick={() => { this.setState({ failed: false }); window.location.href = '/'; }}>Back to home</button>
        </div>
      </div>
    );
  }
}
