import type { RouteObject } from "react-router";

import "./public.css";
import ChangePasswordPage, {
  changePasswordAction,
} from "./views/ChangePasswordPage.tsx";
import HomePage, { homeLoader } from "./views/HomePage.tsx";
import ShellLayout, {
  shellLoader,
  signOutAction,
} from "./views/ShellLayout.tsx";
import SignInPage, { signInAction, signInLoader } from "./views/SignInPage.tsx";

export const publicRoutes: RouteObject[] = [
  {
    path: "/sign-in",
    Component: SignInPage,
    loader: signInLoader,
    action: signInAction,
  },
  {
    path: "/change-password",
    Component: ChangePasswordPage,
    action: changePasswordAction,
  },
];

export const shell = {
  Component: ShellLayout,
  loader: shellLoader,
  action: signOutAction,
} satisfies RouteObject;

export const routes: RouteObject[] = [
  { index: true, Component: HomePage, loader: homeLoader },
];
