"use client";
import { Moon, Sun } from "lucide-react";
export default function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("leadloop-theme", next);
    } catch {}
  }
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label="Toggle color theme"
      title="Toggle color theme"
      onClick={toggle}
    >
      <Moon className="theme-moon" size={17} />
      <Sun className="theme-sun" size={17} />
    </button>
  );
}
