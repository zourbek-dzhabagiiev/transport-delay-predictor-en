import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from './layout/AppShell'
import { DashboardScreen } from './screens/DashboardScreen'
import { IncidentScreen } from './screens/IncidentScreen'
import { AlertsScreen } from './screens/AlertsScreen'
import { TransportScreen } from './screens/TransportScreen'
import { ScenariosScreen } from './screens/ScenariosScreen'

/** Маршруты приложения. Добавляйте новый экран здесь и пункт в NAV (layout/AppShell.tsx). */
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', handle: { title: 'Карта маршрутной сети' }, element: <DashboardScreen /> },
      { path: '/incident/:trId', handle: { title: 'Карточка инцидента' }, element: <IncidentScreen /> },
      { path: '/alerts', handle: { title: 'Алерты и история' }, element: <AlertsScreen /> },
      { path: '/transport', handle: { title: 'Транспорт' }, element: <TransportScreen /> },
      { path: '/scenarios', handle: { title: 'Сценарии' }, element: <ScenariosScreen /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
