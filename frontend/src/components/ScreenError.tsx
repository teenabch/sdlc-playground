import { RotateCw } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from './Button'

/**
 * If a screen fails while drawing, it says so inside the shell, so the app never goes blank
 * (R11.1) and the sidebar still leads elsewhere. Nothing has been saved or lost by it.
 */
export function ScreenError() {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-panel bg-panel p-8">
      <p className="m-0 font-serif text-greeting">Something went wrong on this screen.</p>
      <p className="m-0 text-ink-muted">Your data is safe. Reload the page to try again.</p>
      <div className="flex items-center gap-4">
        <Button variant="quiet" icon={<RotateCw />} onClick={() => window.location.reload()}>
          Reload the page
        </Button>
        <Link to="/" className="font-semibold text-primary-text underline underline-offset-2">
          Back to the dashboard
        </Link>
      </div>
    </div>
  )
}
