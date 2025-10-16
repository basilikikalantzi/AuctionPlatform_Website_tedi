import { createBrowserRouter } from "react-router-dom";
import Welcome from "@/pages/Welcome";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import Home from "@/pages/Home";
import ErrorPage from "@/pages/ErrorPage";
import Private from "./Private";
import UserList from "@/pages/UserList";
import UserDetails from "@/pages/UserDetails";
import Browse from "@/pages/Browse";
import Manage from "@/pages/Manage";
import RoleGate from "./RoleGate";
import AuctionDetail from "@/pages/AuctionDetail";
import Messages from "@/pages/Messages";

export const router = createBrowserRouter([
  { path: "/", element: <Welcome />, errorElement: <ErrorPage /> },
  { path: "/welcome", element: <Welcome />, errorElement: <ErrorPage /> },

  // The auth pages are under GuestOnly (which no longer redirects to /login)
  { path: "/login", element: <Login />, errorElement: <ErrorPage /> },
  { path: "/register", element: <Register />, errorElement: <ErrorPage /> },

  // Protected
  { path: "/home", element: <Private><Home /></Private>, errorElement: <ErrorPage /> },
  { path: "/admin/users", element: <Private><UserList /></Private>, errorElement: <ErrorPage /> },
  { path: "/admin", element: <Private><UserList /></Private>, errorElement: <ErrorPage /> },
  { path: "/admin/users/:id", element: <Private><UserDetails /></Private>, errorElement: <ErrorPage /> },
  { path: "/auctions/browse", element: <Private><Browse /></Private>, errorElement: <ErrorPage /> },
  {
    path: "/auctions/manage",
    element: (
      <Private>
        <RoleGate roles={["seller", "admin"]}>
          <Manage />
        </RoleGate>
      </Private>
    ),
    errorElement: <ErrorPage />,
  },
  { path: "/auctions/:id", element: <AuctionDetail />, errorElement: <ErrorPage /> },
  { path: "/messages", element: <Private><Messages /></Private>, errorElement: <ErrorPage /> },
]);
