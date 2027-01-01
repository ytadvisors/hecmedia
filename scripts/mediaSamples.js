/**
 * Combine image samples from several page sections for the media preflight.
 * Every section must supply at least one usable image, so an empty or renamed
 * section fails clearly instead of being hidden by the other sections.
 */
const combineSectionSamples = sections => {
  sections.forEach(({ name, samples }) => {
    if (!samples.some(sample => sample.url)) {
      throw new Error(`Media preflight: ${name} returned no usable images`);
    }
  });

  const usable = []
    .concat(...sections.map(section => section.samples))
    .filter(sample => sample.url);

  return usable.filter(
    (sample, index) =>
      usable.findIndex(item => item.url === sample.url) === index
  );
};

module.exports = { combineSectionSamples };
