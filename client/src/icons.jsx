// Small inline stroke icons (24x24), so no icon library is needed.
const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const Slash = () => <path d="M3 3l18 18" />;

export const Mic = () => <Svg><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>;
export const MicOff = () => <Svg><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /><Slash /></Svg>;
export const Cam = () => <Svg><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3z" /></Svg>;
export const CamOff = () => <Svg><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3z" /><Slash /></Svg>;
export const Screen = () => <Svg><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4M9 10l3-3 3 3M12 7v6" /></Svg>;
export const Hand = () => <Svg><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11.5V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.5 15a1.5 1.5 0 0 1 2.5-1.6L8 16" /></Svg>;
export const Smile = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></Svg>;
export const Rec = () => <Svg><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" fill="currentColor" /></Svg>;
export const Users = () => <Svg><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></Svg>;
export const Chat = () => <Svg><path d="M4 5h16v11H9l-5 4z" /></Svg>;
export const More = () => <Svg><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></Svg>;
export const Leave = () => <Svg><path d="M3 15.5c5-4.5 13-4.5 18 0l-2.5 2.5-3.5-1.5v-2.5a10 10 0 0 0-6 0v2.5L5.5 18z" /></Svg>;
export const Link = () => <Svg><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Svg>;
export const X = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>;

/** Round icon control with a small label underneath (label hidden on phones, kept as aria-label). */
export function Ctl({ icon, label, state = '', className = '', badge, ...rest }) {
  return (
    <button type="button" className={`ctl ${state} ${className}`} aria-label={label} title={label} {...rest}>
      {icon}
      <span>{label}</span>
      {badge ? <b className="badge" aria-hidden="true">{badge > 9 ? '9+' : badge}</b> : null}
    </button>
  );
}
