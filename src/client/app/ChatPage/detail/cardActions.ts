export const TOUCH_HIT_AREA =
  "relative max-md:after:absolute max-md:after:left-1/2 max-md:after:top-1/2 max-md:after:h-11 max-md:after:w-full max-md:after:min-w-11 max-md:after:-translate-x-1/2 max-md:after:-translate-y-1/2"

export const CARD_PRIMARY_ACTION =
  `${TOUCH_HIT_AREA} gap-[9px] rounded-[9px] bg-primary px-2.5 py-2 text-sm leading-[1.45] font-normal text-primary-foreground hover:bg-primary-hover disabled:opacity-50`

export const CARD_GHOST_ACTION =
  `${TOUCH_HIT_AREA} gap-[9px] rounded-[9px] px-2.5 py-2 text-sm leading-[1.45] font-normal text-foreground hover:bg-hover disabled:opacity-50`

export const CARD_BOX = "my-[18px] rounded-[14px] border border-box-line p-[17px]"
