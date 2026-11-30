import Skeleton from "./Skeleton.jsx";

export default function SkeletonRows({ count = 4, avatar = true, className = "" }) {
  return (
    <ul className={["skeleton-rows", className].filter(Boolean).join(" ")} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="skeleton-rows__row">
          {avatar && <Skeleton width="2rem" height="2rem" className="skeleton--round" />}
          <span className="skeleton-rows__text">
            <Skeleton width={i % 2 ? "55%" : "70%"} height="0.9rem" />
            <Skeleton width="35%" height="0.75rem" />
          </span>
          <Skeleton width="5rem" height="0.9rem" />
        </li>
      ))}
    </ul>
  );
}
