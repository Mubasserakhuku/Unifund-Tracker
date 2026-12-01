interface UniversityCrestProps {
  className?: string;
}

export function UniversityCrest({ className = 'w-9 h-9' }: UniversityCrestProps) {
  return (
    <img
      src="/assets/aistudio/image_fd03b449.png"
      alt="BAUST Logo"
      referrerPolicy="no-referrer"
      className={`object-contain shrink-0 ${className}`}
    />
  );
}
