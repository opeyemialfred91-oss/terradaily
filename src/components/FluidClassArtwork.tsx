import { useState } from 'react';
import { Droplets } from 'lucide-react';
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
  selected?: boolean;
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

export function FluidClassArtwork({
  category,
  size = 'md',
  selected = false,
}: FluidClassArtworkProps) {
  const [imgError, setImgError] = useState(false);
  const photo = FLUID_CLASS_PHOTOS[category];
  const dim =
    size === 'sm'
      ? 'w-10 h-10 rounded-xl'
      : 'w-14 h-14 sm:w-16 sm:h-16 rounded-2xl';
  const frameClass = selected
    ? 'border-[#284B38] dark:border-[#91AD94]'
    : 'border-[#DEDCCF] dark:border-[#24352B]';

  return (
    <div
      className={`${dim} relative overflow-hidden border ${frameClass} shrink-0 bg-[#ECEAE0] dark:bg-[#1E2C23] transition-colors flex items-center justify-center`}
    >
      {imgError ? (
        <Droplets
          className={
            size === 'sm'
              ? 'w-4 h-4 text-[#78977B]'
              : 'w-6 h-6 text-[#78977B]'
          }
          aria-hidden="true"
        />
      ) : (
        <img
          src={photo.src}
          alt={photo.alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
        />
      )}
    </div>
  );
}
