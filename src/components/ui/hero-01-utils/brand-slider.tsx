import { motion } from 'framer-motion';

export interface BrandList {
  image: string;
  name: string;
  lightimg: string;
}

export default function BrandSlider({ brandList, demo }: { brandList: BrandList[]; demo?: boolean }) {
  return (
    <motion.div initial={{ opacity: 0, y: 32 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }} transition={{ duration: 1, delay: 0.6, ease: 'easeInOut' }}
      className="mx-auto flex max-w-6xl flex-col gap-3 py-6 md:py-10">
      <div className="flex items-center justify-center gap-4 px-6 py-3 text-center text-sm text-neutral-600 md:py-4 dark:text-neutral-400">
        <div className="hidden h-0.5 w-40 bg-linear-to-l from-current to-transparent opacity-20 md:block" />
        {demo ? 'Loved by 1000+ big and small brands around the world' : 'Built for teams of every size'}
        <div className="hidden h-0.5 w-40 bg-linear-to-r from-current to-transparent opacity-20 md:block" />
      </div>
      <div className="agency-track flex overflow-hidden py-4" aria-hidden>
        {[0, 1, 2].map(copy => (
          <div key={copy} aria-hidden={copy > 0 || undefined} className="agency-logos flex min-w-full shrink-0 items-center justify-around">
            {brandList.map(brand => (
              <div key={brand.name} className="mx-3 w-36 shrink-0 lg:mx-10">
                <img src={brand.image} alt="" className="h-8 w-full object-contain dark:hidden" />
                <img src={brand.lightimg} alt="" className="hidden h-8 w-full object-contain dark:block" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
