import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router'
import { NotFound } from './components/NotFound'
import { ScreenError } from './components/ScreenError'
import { Shell, type NavItem } from './components/Shell'
import { GlobalSearch } from './crm/GlobalSearch'
import { crmNav, crmRoutes } from './crm/routes'

/**
 * One Shell for the whole app. A later business area adds its nav items and routes beside the
 * CRM's. A screen that fails while drawing shows ScreenError inside the Shell (R11.1).
 */
export function appRoutes(routes: RouteObject[], nav: NavItem[]): RouteObject[] {
  return [
    {
      path: '/',
      element: <Shell nav={nav} search={<GlobalSearch />} />,
      children: [
        {
          errorElement: <ScreenError />,
          children: [
            ...routes,
            {
              path: '*',
              element: <NotFound message="This page no longer exists." backTo="/" backLabel="Back to the dashboard" />,
            },
          ],
        },
      ],
    },
  ]
}

const router = createBrowserRouter(appRoutes(crmRoutes, crmNav))

export function App() {
  return <RouterProvider router={router} />
}
