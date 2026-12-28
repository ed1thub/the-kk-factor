import { cn } from "cn"
import { ChevronDownIcon } from "lucide-react"

// className goes to the box around the select. Same height, border and text size as Input.
function NativeSelect({
  className,
  ...props
}) {
  return (
    <div className={cn("relative has-[select:disabled]:opacity-50", className)} data-slot="native-select-wrapper">
      <select
        data-slot="native-select"
        className="h-9 w-full min-w-0 cursor-pointer appearance-none truncate rounded-lg border border-input bg-card py-1 pr-9 pl-3 text-base transition-colors outline-none pointer-coarse:h-11 disabled:pointer-events-none md:text-sm"
        {...props}
      />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" data-slot="native-select-icon" />
    </div>
  )
}

export { NativeSelect }
