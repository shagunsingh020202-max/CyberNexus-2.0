import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import Shell from "./components/Shell";
import "./index.css";
import { AppProvider } from "./lib/AppContext";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AppProvider><Shell /></AppProvider></BrowserRouter></React.StrictMode>,
);
