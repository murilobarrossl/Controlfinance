import "./SectionHeading.css";

export default function SectionHeading({ title, children, level = 2, status }) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div className="section-heading">
      {status ? (
        <div className="section-heading__row">
          <Heading className="section-heading__title">{title}</Heading>
          {status}
        </div>
      ) : (
        <Heading className="section-heading__title">{title}</Heading>
      )}
      {children && <p className="section-heading__lead">{children}</p>}
    </div>
  );
}
