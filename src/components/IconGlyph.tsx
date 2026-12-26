import {
  Briefcase,
  Car,
  Coffee,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  Music,
  PiggyBank,
  Plane,
  Repeat,
  Shield,
  ShoppingBag,
  Smartphone,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';

interface IconGlyphProps {
  name: string;
  className?: string;
}

export function IconGlyph({ name, className = 'w-4 h-4' }: IconGlyphProps) {
  switch (name) {
    case 'utensils':
      return <Utensils className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'plane':
      return <Plane className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'trending-up':
      return <TrendingUp className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'piggy-bank':
      return <PiggyBank className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'repeat':
      return <Repeat className={className} />;
    default:
      return <Tag className={className} />;
  }
}
