export function Tabs(props: {
  name: string;
  label: string;
  options: readonly string[];
  active: number;
  select: (index: number) => void;
}) {
  function navigate(event: KeyboardEvent) {
    const count = props.options.length;
    let next = props.active;
    switch (event.key) {
      case "ArrowLeft":
        next = (next + count - 1) % count;
        break;
      case "ArrowRight":
        next = (next + 1) % count;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    props.select(next);
    document.getElementById(`${props.name}-tab-${next}`)?.focus();
  }
  return (
    <div role="tablist" aria-label={props.label}>
      {props.options.map((option, index) => (
        <button
          type="button"
          role="tab"
          id={`${props.name}-tab-${index}`}
          aria-controls={props.name}
          aria-selected={props.active === index ? "true" : "false"}
          tabindex={props.active === index ? 0 : -1}
          onKeyDown={navigate}
          onClick={() => props.select(index)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
