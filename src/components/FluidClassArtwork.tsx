import alcoholWinePhoto from '../assets/images/fluid_red_wine_1797581936225.jpg';
import coffeePhoto from '../assets/images/fluid_espresso_coffee_1797581933533.jpg';
import electrolytePhoto from '../assets/images/fluid_electrolyte_drink_1797581933920.jpg';
import fruitJuicePhoto from '../assets/images/fluid_fruit_juice_1797581933383.jpg';
import herbalTeaPhoto from '../assets/images/fluid_herbal_tea.jpg';
import milkPhoto from '../assets/images/fluid_milk_glass_1797581934748.jpg';
import plainWaterPhoto from '../assets/images/fluid_plain_water.jpg';
import sodaPhoto from '../assets/images/fluid_cola_soda_1797581933960.jpg';
import { FluidCategoryId } from '../lib/fluidClassification';

interface FluidClassArtworkProps {
  category: FluidCategoryId;
  size?: 'sm' | 'md';
}

const FLUID_CLASS_PHOTOS: Record<FluidCategoryId, { src: string; alt: string }> = {
  plain_water: {
    src: plainWaterPhoto,
    alt: 'Clear glass carafe of fresh water with mint and cucumber',
  },
  electrolyte_ors: {
    src: electrolytePhoto,
    alt: 'Chilled glass of citrus electrolyte mineral drink',
  },
  herbal_unsweetened_tea: {
    src: herbalTeaPhoto,
    alt: 'Steaming ceramic cup of herbal tea on wooden saucer',
  },
  milk_dairy_alt: {
    src: milkPhoto,
    alt: 'Fresh glass of cold milk beside oats and almonds',
  },
  coffee_caffeinated: {
    src: coffeePhoto,
    alt: 'Ceramic cup of freshly pulled coffee with golden crema',
  },
  fruit_juice: {
    src: fruitJuicePhoto,
    alt: 'Glass of freshly squeezed orange fruit juice with citrus slice',
  },
  sweetened_soda: {
    src: sodaPhoto,
    alt: 'Frosted glass of sparkling dark cola over ice',
  },
  alcohol: {
    src: alcoholWinePhoto,
    alt: 'Crystal stemmed glass of red wine on natural oak wood',
  },
};

const ARTWORK_RING_BORDER: Record<FluidCategoryId, string> = {
  plain_water: 'ring-sky-500/35 border-sky-500/30',
  electrolyte_ors: 'ring-teal-500/35 border-teal-500/30',
  herbal_unsweetened_tea: 'ring-emerald-500/35 border-emerald-500/30',
  milk_dairy_alt: 'ring-amber-500/30 border-amber-500/25',
  coffee_caffeinated: 'ring-amber-600/35 border-amber-600/30',
  fruit_juice: 'ring-orange-500/35 border-orange-500/30',
  sweetened_soda: 'ring-rose-500/35 border-rose-500/30',
  alcohol: 'ring-rose-600/40 border-rose-600/35',
};

export function FluidClassArtwork({ category, size = 'md' }: FluidClassArtworkProps) {
  const photo = FLUID_CLASS_PHOTOS[category];
  const dim =
    size === 'sm'
      ? 'w-10 h-10 rounded-xl'
      : 'w-14 h-14 sm:w-16 sm:h-16 rounded-2xl';

  return (
    <div
      className={`${dim} relative overflow-hidden border ring-1 ${ARTWORK_RING_BORDER[category]} shrink-0 bg-stone-100 dark:bg-emerald-950/60 shadow-xs`}
    >
      <img
        src={photo.src}
        alt={photo.alt}
        loading="lazy"
        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
      />
    </div>
  );
}
