import { categoryIconFor } from "./categoryIcons.js";
import "./CategoryIcon.css";

export default function CategoryIcon({ name, color, className = "" }) {
  const Icon = categoryIconFor(name);
  return (
    <span className={`category-icon ${className}`.trim()} style={color ? { "--category-icon-color": color } : undefined} aria-hidden="true">
      <Icon />
    </span>
  );
}
