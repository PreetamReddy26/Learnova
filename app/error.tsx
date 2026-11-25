"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"

// Route-level error boundary: a failed query or thrown action shows a friendly
// retry screen instead of a blank page.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center"
    >
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Something went wrong
      </h1>
      <p className="max-w-md text-muted-foreground">
        We hit an unexpected problem. Your data is safe. Try again, and if it keeps happening, let
        us know using the Feedback button.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  )
}
