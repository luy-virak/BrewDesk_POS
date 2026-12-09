import React from "react";

interface MaterialIconProps {
  name: string;
  className?: string;
  filled?: boolean;
}

export const MaterialIcon: React.FC<MaterialIconProps> = ({
  name,
  className = "",
  filled = false,
}) => (
  <span
    aria-hidden="true"
    className={`material-symbols-outlined ${
      filled ? "material-symbols-filled" : ""
    } ${className}`}
  >
    {name}
  </span>
);
