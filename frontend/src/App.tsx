import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from './layout/AppShell'
import { DashboardScreen } from './screens/DashboardScreen'
import { IncidentScreen } from './screens/IncidentScreen'
import { AlertsScreen } from './screens/AlertsScreen'
import { TransportScreen } from './screens/TransportScreen'
import { ScenariosScreen } from './screens/ScenariosScreen'

/** App routes. Add a new screen here and an item to NAV (layout/AppShell.tsx). */
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', handle: { title: 'Route network map' }, element: <DashboardScreen /> },
      { path: '/incident/:trId', handle: { title: 'Incident card' }, element: <IncidentScreen /> },
      { path: '/alerts', handle: { title: 'Alerts and history' }, element: <AlertsScreen /> },
      { path: '/transport', handle: { title: 'Vehicles' }, element: <TransportScreen /> },
      { path: '/scenarios', handle: { title: 'Scenarios' }, element: <ScenariosScreen /> },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' })

export default function App() {
  return <RouterProvider router={router} />
}
