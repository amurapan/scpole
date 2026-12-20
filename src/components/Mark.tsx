export function Mark() {
  return (
    <svg
      className="pole-mark"
      width="44"
      height="40"
      viewBox="0 0 48 40"
      fill="none"
      aria-hidden="true"
    >
      {[9, 17, 25, 33, 41].map((x, i) => (
        <path
          key={x}
          stroke="currentColor"
          strokeWidth="5.3"
          strokeLinecap="round"
          d={`M${x - 4} ${[26, 32, 35, 30, 23][i]}l${[2, 5, 7, 5, 2][i]} -${[10, 23, 30, 22, 9][i]}`}
        />
      ))}
    </svg>
  );
}
