import React from 'react';

// Decorative humanoid figure for Agent Nabu; the animation is CSS-only and speeds up while a reply is pending.
export default function NabuRobot({ thinking = false, working = false }) {
  return (
    <div className={`nabu-robot${thinking ? ' is-thinking' : ''}${working ? ' is-working' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 160 190" focusable="false">
        <ellipse className="nabu-shadow" cx="80" cy="184" rx="34" ry="5" />
        <g className="nabu-body">
          <g className="nabu-leg nabu-leg-left"><rect x="58" y="128" width="16" height="44" rx="6" /><rect x="53" y="168" width="26" height="12" rx="6" className="nabu-foot" /></g>
          <g className="nabu-leg nabu-leg-right"><rect x="86" y="128" width="16" height="44" rx="6" /><rect x="81" y="168" width="26" height="12" rx="6" className="nabu-foot" /></g>
          <g className="nabu-arm nabu-arm-left"><rect x="30" y="80" width="14" height="46" rx="7" /><circle cx="37" cy="130" r="8" className="nabu-joint" /></g>
          <g className="nabu-arm nabu-arm-right"><rect x="116" y="80" width="14" height="46" rx="7" /><circle cx="123" cy="130" r="8" className="nabu-joint" /></g>
          <rect x="42" y="74" width="76" height="62" rx="16" className="nabu-torso" />
          <rect x="62" y="88" width="36" height="24" rx="6" className="nabu-chest" />
          <circle cx="72" cy="100" r="3" className="nabu-light nabu-light-a" />
          <circle cx="80" cy="100" r="3" className="nabu-light nabu-light-b" />
          <circle cx="88" cy="100" r="3" className="nabu-light nabu-light-c" />
          <rect x="72" y="64" width="16" height="12" rx="4" className="nabu-neck" />
          <g className="nabu-head">
            <line x1="80" y1="14" x2="80" y2="26" className="nabu-antenna" />
            <circle cx="80" cy="12" r="5" className="nabu-bulb" />
            <rect x="52" y="26" width="56" height="42" rx="14" className="nabu-face" />
            <rect x="60" y="38" width="40" height="18" rx="9" className="nabu-visor" />
            <ellipse cx="71" cy="47" rx="4" ry="5" className="nabu-eye" />
            <ellipse cx="89" cy="47" rx="4" ry="5" className="nabu-eye" />
          </g>
          <g className="nabu-spark">
            <path d="M146 150 l8 -8 M150 158 l12 -2 M142 142 l2 -10" />
          </g>
        </g>
      </svg>
    </div>
  );
}
