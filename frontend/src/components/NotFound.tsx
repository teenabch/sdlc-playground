import { Link } from 'react-router'

/** "This deal no longer exists", with a link back to its section (R3.6, D3). */
export function NotFound({ message, backTo, backLabel }: { message: string; backTo: string; backLabel: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel bg-panel p-8">
      <p className="m-0 font-serif text-greeting">{message}</p>
      <Link to={backTo} className="font-semibold text-primary-text underline underline-offset-2">
        {backLabel}
      </Link>
    </div>
  )
}
