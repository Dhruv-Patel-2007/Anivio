"use client";
import dynamic from "next/dynamic";
export default dynamic(() => import("./Editor"), {
  ssr: false,
  loading: () => <div className="tiptap">Preparing editor…</div>,
});
