import { isRouteErrorResponse, useRouteError, Link } from "react-router-dom";

export default function ErrorPage() {
  // Read the route error provided by react-router (could be any thrown value)
  const err = useRouteError();

  // Default UI copy for unknown errors
  let title = "Something went wrong";
  let message = "Please try again or return to the home page.";

  if (isRouteErrorResponse(err)) {
    // react-router typed error (e.g., 404/500 with status & statusText)
    title = `Error ${err.status}`;
    message = err.statusText || message;
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Title + message */}
      <h2>{title}</h2>
      <p>{message}</p>

      {/* Link back to the app's home route */}
      <p><Link to="/">Go to Home</Link></p>
    </div>
  );
}

