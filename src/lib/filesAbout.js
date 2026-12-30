import { createContext } from "react";
// what a kept file belongs to, for the list of files in this browser: (package id or "hill:<task id>") =>
// { key, title, done } or null. Given by the Clip Studio screen, which knows the tasks.
export const FilesAbout = createContext(() => null);
