import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Dna, Dumbbell, LayoutGrid, MoreHorizontal, ShoppingBag, Users, Wallet, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BetaBadge } from '@/components/ui/beta-badge';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { openFriendLink } from '@/lib/friendLinkUi';

const tools = [
  { label: 'Wallet', path: '/wallet', icon: Wallet },
  { label: 'Shop', path: '/marketplace', icon: ShoppingBag },
  { label: 'VYBE DNA', path: '/vybe-dna', icon: Dna },
  { label: 'VYBE MOVE', path: '/workout', icon: Dumbbell },
];
const toolClass = 'flex min-h-16 min-w-0 items-center gap-3 rounded-2xl border border-border/50 bg-card/70 px-4 py-3 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function HomeToolsHeader({ onCustomize, children, showFitness = false }: { showFitness?: boolean; onCustomize?: () => void; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openFriendAfterClose = useRef(false);
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <h1 className="text-lg font-bold tracking-tight">Home</h1>
      <div className="flex items-center gap-1">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" className="min-h-11 h-auto gap-2 rounded-xl px-3 text-sm whitespace-normal">
              <Compass className="h-4 w-4 shrink-0" aria-hidden />Explore tools
            </Button>
          </SheetTrigger>
          <SheetContent hideCloseButton disableInternalScroll className="flex flex-col" onCloseAutoFocus={event => {
            if (openFriendAfterClose.current) {
              openFriendAfterClose.current = false;
              event.preventDefault();
              openFriendLink();
            }
          }}>
            <div className="shrink-0 p-4 pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <SheetTitle>Explore tools</SheetTitle>
                </div>
                <SheetClose asChild>
                  <Button variant="ghost" size="icon" className="shrink-0" style={{ width: 44, height: 44 }} aria-label="Close Explore tools"><X className="h-5 w-5" /></Button>
                </SheetClose>
              </div>
              <SheetDescription className="mt-1">Your shortcuts and personal widgets, together in one place.</SheetDescription>
            </div>
            <div className="min-h-0 overflow-y-auto p-4">
              <nav aria-label="VYBE tools" className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 9rem), 1fr))' }}>
                {tools.filter(tool => tool.path !== '/workout' || showFitness).map(({ label, path, icon: Icon }) => (
                  <SheetClose asChild key={path}>
                    <Link to={path} className={toolClass}><Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden /><span>{label}</span>{path === '/workout' && <BetaBadge />}</Link>
                  </SheetClose>
                ))}
                <SheetClose asChild>
                  <button type="button" className={toolClass} onClick={() => { openFriendAfterClose.current = true; }}>
                    <Users className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                    <span>Friend Link<span className="block text-xs font-normal text-muted-foreground">Show or scan a friend’s QR code</span></span>
                  </button>
                </SheetClose>
              </nav>
              <div className="mt-5">{children}</div>
            </div>
          </SheetContent>
        </Sheet>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 rounded-xl" aria-label="Home menu"><MoreHorizontal className="h-5 w-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onCustomize} className="min-h-11 gap-2"><LayoutGrid className="h-4 w-4" />Customize</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
