import React from 'react'
import ReactDOM from 'react-dom/client'
import './App.css'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { installTelemetry } from './utils/telemetry'
import { session } from './utils/api'

// Breadcrumbs + automatic error reports (see utils/telemetry.js).
installTelemetry({ tokenGetter: () => session.access() })

const root = ReactDOM.createRoot(document.getElementById('root'))
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)