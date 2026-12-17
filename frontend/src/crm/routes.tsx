// The CRM's routes and nav items, given to App.tsx (spec D3).

import { Briefcase, Building, LayoutDashboard, SquareKanban, Users } from 'lucide-react'
import type { RouteObject } from 'react-router'
import type { NavItem } from '../components/Shell'
import { ContactPage } from './pages/ContactPage'
import { ContactsPage } from './pages/ContactsPage'
import { DealPage } from './pages/DealPage'
import { DealsPage } from './pages/DealsPage'
import { OrganizationPage } from './pages/OrganizationPage'
import { OrganizationsPage } from './pages/OrganizationsPage'
import { PipelinePage } from './pages/PipelinePage'
import { DashboardPage } from './pages/DashboardPage'

export const crmNav: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/organizations', label: 'Organizations', icon: Building },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/deals', label: 'Deals', icon: Briefcase },
  { to: '/pipeline', label: 'Pipeline', icon: SquareKanban },
]

export const crmRoutes: RouteObject[] = [
  { index: true, element: <DashboardPage /> },
  { path: 'organizations', element: <OrganizationsPage /> },
  { path: 'organizations/:id', element: <OrganizationPage /> },
  { path: 'contacts', element: <ContactsPage /> },
  { path: 'contacts/:id', element: <ContactPage /> },
  { path: 'deals', element: <DealsPage /> },
  { path: 'deals/:id', element: <DealPage /> },
  { path: 'pipeline', element: <PipelinePage /> },
]
