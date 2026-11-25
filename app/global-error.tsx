"use client"

// Last-resort boundary for errors in the root layout itself. It must render its
// own <html> and <body>.
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: "1rem",
          textAlign: "center",
          padding: "1.5rem",
        }}
      >
        <h1>Something went wrong</h1>
        <p>Please reload the page. Your data is safe.</p>
        <button onClick={reset}>Try again</button>
      </body>
    </html>
  )
}
