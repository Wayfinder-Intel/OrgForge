import { lookupComponentClass } from '../data/componentClasses';
import type { BlueprintItem } from '../types/ops';

type WireframeKind =
  | 'shield'
  | 'quantum'
  | 'power'
  | 'cooler'
  | 'radar'
  | 'mining'
  | 'golem-ore-pod'
  | 'misc-pod'
  | 'missile'
  | 'ship-weapon'
  | 'ship-gatling'
  | 'ship-cannon'
  | 'armor'
  | 'armor-suit'
  | 'armor-chest'
  | 'armor-arms'
  | 'armor-legs'
  | 'undersuit'
  | 'backpack'
  | 'fps-weapon'
  | 'fps-smg'
  | 'fps-sniper'
  | 'fps-shotgun'
  | 'fps-lmg'
  | 'pistol'
  | 'optic'
  | 'magazine'
  | 'scu-box';

type WireframeItemLike = Pick<BlueprintItem, 'name' | 'category'> & {
  size?: string;
  grade?: string;
};

function resolveWireframeKind(item: WireframeItemLike): WireframeKind {
  const cat = `${item.category} ${item.name}`.toLowerCase();
  if (cat.includes('shield')) return 'shield';
  if (cat.includes('quantum')) return 'quantum';
  if (cat.includes('power')) return 'power';
  if (cat.includes('cooler')) return 'cooler';
  if (cat.includes('radar') || cat.includes('scanner')) return 'radar';
  if (cat.includes('golem') && (cat.includes('pod') || cat.includes('bag'))) return 'golem-ore-pod';
  if (
    cat.includes('ore pod') ||
    cat.includes('mining bag') ||
    cat.includes('saddlebag') ||
    cat.includes('saddle bag') ||
    (cat.includes('pod') &&
      (cat.includes('misc') ||
        cat.includes('prospector') ||
        cat.includes('mole') ||
        cat.includes('argo') ||
        cat.includes('ore')))
  ) {
    return 'misc-pod';
  }
  if (cat.includes('mining')) return 'mining';
  if (cat.includes('missile') || cat.includes('torpedo') || cat.includes('ordnance')) {
    return 'missile';
  }
  if (cat.includes('backpack')) return 'backpack';
  if (/\b(crate|stor-all|container|cargo box|scu)\b/.test(cat)) return 'scu-box';
  if (cat.includes('magazine') || cat.includes('ammo') || cat.includes('mag ')) return 'magazine';
  if (/\b(optic|scope|sight|reflex|holo)\b/.test(cat)) return 'optic';
  if (cat.includes('sidearm') || cat.includes('pistol')) return 'pistol';
  if (/\b(undersuit|flightsuit|flight suit)\b/.test(cat)) return 'undersuit';
  if (cat.includes('helmet')) return 'armor';
  if (/\b(core|chest|torso)\b/.test(cat)) return 'armor-chest';
  if (/\b(arms?|gauntlets?|gloves?)\b/.test(cat)) return 'armor-arms';
  if (/\b(legs?|boots?|greaves)\b/.test(cat)) return 'armor-legs';
  if (cat.includes('armor') || cat.includes('suit')) return 'armor-suit';
  if (
    cat.includes('sniper') ||
    /\b(a03|p6-lr|arrowhead|atzkav|scalpel)\b/.test(cat)
  ) {
    return 'fps-sniper';
  }
  if (
    cat.includes('shotgun') ||
    /\b(br-2|ravager|r97|devastator)\b/.test(cat)
  ) {
    return 'fps-shotgun';
  }
  if (/\b(lmg|fs-9|demeco|f55)\b/.test(cat)) {
    return 'fps-lmg';
  }
  if (/\b(smg|p8-sc|c54|lumin|custodian|ripper)\b/.test(cat)) {
    return 'fps-smg';
  }
  if (
    cat.includes('fps') ||
    cat.includes('primary weapon') ||
    cat.includes('rifle')
  ) {
    return 'fps-weapon';
  }
  if (cat.includes('gatling')) return 'ship-gatling';
  if (cat.includes('cannon')) return 'ship-cannon';
  return 'ship-weapon';
}

const WIREFRAME_IMAGES: Partial<Record<WireframeKind, string>> = {
  shield: '/wireframes/shield.png',
  quantum: '/wireframes/quantum.png',
  power: '/wireframes/power.png',
  cooler: '/wireframes/cooler.png',
  radar: '/wireframes/radar.png',
  mining: '/wireframes/mining.png',
  'golem-ore-pod': '/wireframes/golem-ore-pod.png',
  'misc-pod': '/wireframes/misc-pod.png',
  missile: '/wireframes/missile.png',
  'ship-weapon': '/wireframes/ship-weapon.png',
  'ship-gatling': '/wireframes/ship-gatling.png',
  'ship-cannon': '/wireframes/ship-cannon.png',
  armor: '/wireframes/armor.png',
  'armor-suit': '/wireframes/armor-suit.png',
  'armor-chest': '/wireframes/armor-chest.png',
  'armor-arms': '/wireframes/armor-arms.png',
  'armor-legs': '/wireframes/armor-legs.png',
  undersuit: '/wireframes/undersuit.png',
  backpack: '/wireframes/backpack.png',
  'fps-weapon': '/wireframes/fps-weapon.png',
  'fps-smg': '/wireframes/fps-smg.png',
  'fps-sniper': '/wireframes/fps-sniper.png',
  'fps-shotgun': '/wireframes/fps-shotgun.png',
  'fps-lmg': '/wireframes/fps-lmg.png',
  pistol: '/wireframes/pistol.png',
  optic: '/wireframes/optic.png',
  magazine: '/wireframes/magazine.png',
  'scu-box': '/wireframes/scu-box.png',
};

export function resolveWireframeImage(item: WireframeItemLike): string | undefined {
  return WIREFRAME_IMAGES[resolveWireframeKind(item)];
}

export function ComponentWireframe({
  item,
  size = 'hero',
}: {
  item: WireframeItemLike;
  size?: 'hero' | 'card' | 'list' | 'compact';
}) {
  const kind = resolveWireframeKind(item);
  const imageSrc = WIREFRAME_IMAGES[kind];
  const compClass = lookupComponentClass(item.name);
  const tag =
    [
      item.size,
      item.grade,
      compClass && !item.grade?.toLowerCase().includes(compClass.toLowerCase()) ? compClass : '',
    ]
      .filter(Boolean)
      .join(' · ') || item.category.slice(0, 6);
  const isHero = size === 'hero';
  const isLarge = size === 'hero' || size === 'card';
  const boxSizeClass =
    size === 'hero'
      ? 'h-28 w-28'
      : size === 'card'
        ? 'h-24 w-24'
        : size === 'list'
          ? 'h-16 w-16'
          : 'h-14 w-14';

  return (
    <div
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-[#3B4352]/70 bg-[#101216] ${boxSizeClass}`}
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(139,146,158,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.07) 1px, transparent 1px)',
        backgroundSize: isLarge ? '14px 14px' : '10px 10px',
      }}
    >
      {/* Subtle corner registration ticks */}
      <span
        className={`pointer-events-none absolute border-t border-l border-[#9DA938]/70 ${
          isLarge ? 'top-1 left-1 h-1.5 w-1.5' : 'top-0.5 left-0.5 h-1 w-1'
        }`}
      />
      <span
        className={`pointer-events-none absolute border-t border-r border-[#9DA938]/70 ${
          isLarge ? 'top-1 right-1 h-1.5 w-1.5' : 'top-0.5 right-0.5 h-1 w-1'
        }`}
      />
      <span
        className={`pointer-events-none absolute border-b border-l border-[#9DA938]/70 ${
          isLarge ? 'bottom-1 left-1 h-1.5 w-1.5' : 'bottom-0.5 left-0.5 h-1 w-1'
        }`}
      />
      <span
        className={`pointer-events-none absolute border-r border-b border-[#9DA938]/70 ${
          isLarge ? 'right-1 bottom-1 h-1.5 w-1.5' : 'right-0.5 bottom-0.5 h-1 w-1'
        }`}
      />

      {imageSrc ? (
        <img
          src={imageSrc}
          alt=""
          loading="lazy"
          className={`object-contain drop-shadow-[0_0_5px_rgba(34,211,238,0.28)] ${
            isHero ? 'h-[88%] w-[88%] pb-2.5' : 'h-[90%] w-[90%]'
          }`}
        />
      ) : (
        <svg
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={isHero ? 'h-22 w-22' : size === 'list' ? 'h-12 w-12' : 'h-9 w-9'}
        >
        {/* Faint center crosshairs */}
        <line x1="50" y1="8" x2="50" y2="92" stroke="#525D70" strokeWidth="0.6" strokeDasharray="2 3" />
        <line x1="8" y1="50" x2="92" y2="50" stroke="#525D70" strokeWidth="0.6" strokeDasharray="2 3" />

        {kind === 'shield' && (
          <g strokeLinecap="square" strokeLinejoin="miter">
            <polygon points="50,14 78,28 78,64 50,86 22,64 22,28" stroke="#9DA938" strokeWidth="1.4" />
            <polygon points="50,22 70,33 70,60 50,76 30,60 30,33" stroke="#8B929E" strokeWidth="1" />
            <circle cx="50" cy="49" r="11" stroke="#C86428" strokeWidth="1.3" />
            <circle cx="50" cy="49" r="4" stroke="#9DA938" strokeWidth="1.1" />
            <line x1="22" y1="49" x2="39" y2="49" stroke="#8B929E" strokeWidth="1" />
            <line x1="61" y1="49" x2="78" y2="49" stroke="#8B929E" strokeWidth="1" />
            <line x1="30" y1="33" x2="22" y2="28" stroke="#525D70" strokeWidth="0.9" />
            <line x1="70" y1="33" x2="78" y2="28" stroke="#525D70" strokeWidth="0.9" />
            <line x1="30" y1="60" x2="22" y2="64" stroke="#525D70" strokeWidth="0.9" />
            <line x1="70" y1="60" x2="78" y2="64" stroke="#525D70" strokeWidth="0.9" />
          </g>
        )}

        {kind === 'quantum' && (
          <g>
            <ellipse cx="50" cy="50" rx="32" ry="18" stroke="#9DA938" strokeWidth="1.4" />
            <ellipse cx="50" cy="50" rx="22" ry="11" stroke="#8B929E" strokeWidth="1" />
            <ellipse cx="50" cy="50" rx="11" ry="26" stroke="#C86428" strokeWidth="1.2" />
            <circle cx="50" cy="50" r="6" stroke="#E6E8EC" strokeWidth="1.2" />
            <rect x="16" y="45" width="8" height="10" stroke="#9DA938" strokeWidth="1.1" />
            <rect x="76" y="45" width="8" height="10" stroke="#9DA938" strokeWidth="1.1" />
          </g>
        )}

        {kind === 'power' && (
          <g>
            <rect x="24" y="22" width="52" height="56" stroke="#9DA938" strokeWidth="1.4" />
            <rect x="33" y="30" width="34" height="40" stroke="#8B929E" strokeWidth="1" />
            <line x1="24" y1="34" x2="16" y2="34" stroke="#C86428" strokeWidth="1.4" />
            <line x1="24" y1="50" x2="16" y2="50" stroke="#C86428" strokeWidth="1.4" />
            <line x1="24" y1="66" x2="16" y2="66" stroke="#C86428" strokeWidth="1.4" />
            <line x1="76" y1="34" x2="84" y2="34" stroke="#C86428" strokeWidth="1.4" />
            <line x1="76" y1="50" x2="84" y2="50" stroke="#C86428" strokeWidth="1.4" />
            <line x1="76" y1="66" x2="84" y2="66" stroke="#C86428" strokeWidth="1.4" />
            <polygon points="52,37 44,51 51,51 48,63 57,49 50,49" stroke="#C86428" strokeWidth="1.2" />
          </g>
        )}

        {kind === 'cooler' && (
          <g>
            <rect x="20" y="20" width="60" height="60" stroke="#8B929E" strokeWidth="1.3" />
            <rect x="26" y="26" width="48" height="48" stroke="#9DA938" strokeWidth="1.2" />
            <line x1="26" y1="36" x2="74" y2="36" stroke="#8B929E" strokeWidth="1" />
            <line x1="26" y1="45" x2="74" y2="45" stroke="#8B929E" strokeWidth="1" />
            <line x1="26" y1="55" x2="74" y2="55" stroke="#8B929E" strokeWidth="1" />
            <line x1="26" y1="64" x2="74" y2="64" stroke="#8B929E" strokeWidth="1" />
            <circle cx="50" cy="50" r="14" stroke="#C86428" strokeWidth="1.3" />
            <circle cx="50" cy="50" r="4" stroke="#E6E8EC" strokeWidth="1" />
          </g>
        )}

        {kind === 'radar' && (
          <g>
            <circle cx="50" cy="50" r="32" stroke="#8B929E" strokeWidth="1" />
            <circle cx="50" cy="50" r="21" stroke="#9DA938" strokeWidth="1.2" strokeDasharray="4 3" />
            <circle cx="50" cy="50" r="10" stroke="#8B929E" strokeWidth="1" />
            <line x1="50" y1="50" x2="74" y2="28" stroke="#C86428" strokeWidth="1.5" />
            <circle cx="66" cy="36" r="2.5" fill="#9DA938" />
            <circle cx="36" cy="60" r="2" fill="#C86428" />
          </g>
        )}

        {kind === 'mining' && (
          <g>
            <rect x="16" y="38" width="40" height="24" stroke="#9DA938" strokeWidth="1.4" />
            <polygon points="56,36 74,42 74,58 56,64" stroke="#C86428" strokeWidth="1.3" />
            <line x1="74" y1="46" x2="88" y2="46" stroke="#9DA938" strokeWidth="1.2" />
            <line x1="74" y1="50" x2="91" y2="50" stroke="#C86428" strokeWidth="1.5" />
            <line x1="74" y1="54" x2="88" y2="54" stroke="#9DA938" strokeWidth="1.2" />
            <line x1="26" y1="38" x2="26" y2="62" stroke="#8B929E" strokeWidth="1" />
            <line x1="36" y1="38" x2="36" y2="62" stroke="#8B929E" strokeWidth="1" />
            <rect x="24" y="62" width="22" height="10" stroke="#8B929E" strokeWidth="1.1" />
          </g>
        )}

        {kind === 'ship-weapon' && (
          <g>
            <rect x="14" y="42" width="38" height="16" stroke="#9DA938" strokeWidth="1.4" />
            <rect x="52" y="44" width="34" height="5" stroke="#E6E8EC" strokeWidth="1.1" />
            <rect x="52" y="51" width="30" height="5" stroke="#8B929E" strokeWidth="1.1" />
            <line x1="86" y1="46.5" x2="92" y2="46.5" stroke="#C86428" strokeWidth="1.5" />
            <polygon points="22,58 44,58 40,70 26,70" stroke="#C86428" strokeWidth="1.2" />
            <rect x="22" y="34" width="18" height="8" stroke="#8B929E" strokeWidth="1" />
          </g>
        )}

        {kind === 'armor' && (
          <g>
            <polygon points="50,16 68,26 70,50 62,64 38,64 30,50 32,26" stroke="#9DA938" strokeWidth="1.4" />
            <polygon points="36,38 64,38 60,50 40,50" stroke="#C86428" strokeWidth="1.3" />
            <line x1="50" y1="16" x2="50" y2="38" stroke="#8B929E" strokeWidth="0.9" />
            <polygon points="34,64 66,64 74,82 26,82" stroke="#8B929E" strokeWidth="1.2" />
            <line x1="42" y1="56" x2="58" y2="56" stroke="#9DA938" strokeWidth="1" />
          </g>
        )}

        {kind === 'backpack' && (
          <g>
            <rect x="26" y="20" width="48" height="60" rx="4" stroke="#9DA938" strokeWidth="1.4" />
            <rect x="33" y="27" width="34" height="22" stroke="#C86428" strokeWidth="1.2" />
            <rect x="33" y="54" width="34" height="18" stroke="#8B929E" strokeWidth="1.1" />
            <line x1="20" y1="30" x2="26" y2="30" stroke="#8B929E" strokeWidth="1.2" />
            <line x1="20" y1="68" x2="26" y2="68" stroke="#8B929E" strokeWidth="1.2" />
            <line x1="74" y1="30" x2="80" y2="30" stroke="#8B929E" strokeWidth="1.2" />
            <line x1="74" y1="68" x2="80" y2="68" stroke="#8B929E" strokeWidth="1.2" />
          </g>
        )}

        {kind === 'fps-weapon' && (
          <g>
            <polygon points="14,48 28,42 74,42 74,52 54,52 48,68 40,68 44,54 28,54 14,58" stroke="#9DA938" strokeWidth="1.4" />
            <line x1="74" y1="45" x2="88" y2="45" stroke="#E6E8EC" strokeWidth="1.4" />
            <rect x="36" y="34" width="20" height="6" stroke="#C86428" strokeWidth="1.2" />
            <polygon points="56,52 64,52 62,67 55,67" stroke="#8B929E" strokeWidth="1.1" />
          </g>
        )}
      </svg>
      )}

      {/* Bottom-right micro spec stamp */}
      {isHero && (
        <span className="font-mono-tech pointer-events-none absolute right-1.5 bottom-1 text-[8px] font-semibold tracking-wider text-[#8B929E] uppercase">
          {tag}
        </span>
      )}
    </div>
  );
}
