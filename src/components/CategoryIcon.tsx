import {
  BatteryCharging,
  Cable,
  Camera,
  Car,
  Cpu,
  Fingerprint,
  Headphones,
  Layers,
  Mic,
  MonitorSmartphone,
  Package,
  Plug,
  Power,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Speaker,
  Square,
  Usb,
  Volume2,
  Wifi,
  Wrench,
  Zap,
  Disc,
  Radio,
  Box,
} from 'lucide-react';

interface CategoryIconProps {
  name?: string | null;
  productType?: string | null;
  className?: string;
}

/**
 * Simple, recognizable Lucide icon for all 12 Accessory categories,
 * all 17 Spare Part categories, and Product types.
 */
export function CategoryIcon({ name, productType, className = 'w-4 h-4' }: CategoryIconProps) {
  const n = (name || '').trim().toLowerCase();
  const pt = (productType || '').trim().toLowerCase();

  // Exact 12 Accessory categories
  if (n.includes('phone case') || n === 'cases' || n === 'coques') return <Square className={`${className} text-indigo-600`} />;
  if (n.includes('screen protector') || n.includes('protector') || n.includes('tempered')) return <Shield className={`${className} text-cyan-600`} />;
  if (n.includes('wireless charger')) return <Wifi className={`${className} text-violet-600`} />;
  if (n.includes('car charger')) return <Car className={`${className} text-amber-600`} />;
  if (n === 'chargers' || n.includes('charger')) return <Plug className={`${className} text-orange-600`} />;
  if (n.includes('usb-c') || n.includes('type-c')) return <Usb className={`${className} text-blue-600`} />;
  if (n.includes('lightning')) return <Zap className={`${className} text-yellow-600`} />;
  if (n.includes('micro-usb') || n.includes('cable')) return <Cable className={`${className} text-slate-600`} />;
  if (n.includes('power bank')) return <BatteryCharging className={`${className} text-emerald-600`} />;
  if (n.includes('wireless earbud') || n.includes('earbud') || n.includes('airpod')) return <Disc className={`${className} text-pink-600`} />;
  if (n.includes('wired headphone') || n.includes('headphone')) return <Headphones className={`${className} text-purple-600`} />;
  if (n.includes('earphone')) return <Radio className={`${className} text-rose-600`} />;

  // Spare part categories
  if (n.includes('screen') || n.includes('display') || n.includes('lcd') || n.includes('oled')) return <MonitorSmartphone className={`${className} text-sky-600`} />;
  if (n.includes('batter')) return <BatteryCharging className={`${className} text-emerald-600`} />;
  if (n.includes('charging port')) return <Usb className={`${className} text-blue-600`} />;
  if (n.includes('charging flex')) return <Cable className={`${className} text-indigo-600`} />;
  if (n.includes('power button')) return <Power className={`${className} text-red-600`} />;
  if (n.includes('volume button')) return <SlidersHorizontal className={`${className} text-amber-600`} />;
  if (n.includes('camera')) return <Camera className={`${className} text-slate-700`} />;
  if (n.includes('speaker')) return <Speaker className={`${className} text-teal-600`} />;
  if (n.includes('earpiece')) return <Volume2 className={`${className} text-cyan-600`} />;
  if (n.includes('microphone') || n.includes('mic')) return <Mic className={`${className} text-rose-600`} />;
  if (n.includes('motherboard') || n.includes('ic')) return <Cpu className={`${className} text-violet-700`} />;
  if (n.includes('sim tray')) return <Box className={`${className} text-slate-600`} />;
  if (n.includes('back cover') || n.includes('frame') || n.includes('back glass')) return <Layers className={`${className} text-orange-600`} />;
  if (n.includes('fingerprint') || n.includes('sensor')) return <Fingerprint className={`${className} text-fuchsia-600`} />;
  if (n.includes('flex')) return <Cable className={`${className} text-teal-600`} />;

  // Fallback by product_type
  if (pt === 'phone') return <Smartphone className={`${className} text-blue-600`} />;
  if (pt === 'charger') return <Plug className={`${className} text-orange-600`} />;
  if (pt === 'cable') return <Cable className={`${className} text-slate-600`} />;
  if (pt === 'battery') return <BatteryCharging className={`${className} text-emerald-600`} />;
  if (pt === 'screen') return <MonitorSmartphone className={`${className} text-sky-600`} />;
  if (pt === 'spare_part') return <Wrench className={`${className} text-slate-600`} />;
  return <Package className={`${className} text-slate-500`} />;
}
