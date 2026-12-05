import React from "react";
import ReactDOM from "react-dom/client";
import "../base.css";
import "./collection.css";
import { initMenu } from "../menu";
import Collection from "./Collection";

initMenu();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Collection />
  </React.StrictMode>,
);
