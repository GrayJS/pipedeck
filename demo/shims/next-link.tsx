import React from "react";
import { navigateHash } from "./next-navigation";

interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
}

export default function Link({ href, onClick, children, ...rest }: LinkProps) {
  const isExternal = /^https?:\/\//i.test(href);
  if (isExternal) {
    return (
      <a href={href} onClick={onClick} {...rest}>
        {children}
      </a>
    );
  }

  const normalized = href.startsWith("/") ? href : `/${href}`;
  return (
    <a
      href={`#${normalized}`}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigateHash(normalized);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
