const { combineSectionSamples } = require("./mediaSamples");

const image = name => ({
  title: name,
  url: `https://media.example.com/${name}.jpg`
});

describe("combineSectionSamples", () => {
  it("combines sections, drops unusable samples and removes duplicates", () => {
    expect(
      combineSectionSamples([
        {
          name: "Spotlight",
          samples: [image("a"), { title: "none", url: undefined }]
        },
        { name: "Two on the Aisle", samples: [image("a"), image("b")] }
      ])
    ).toEqual([image("a"), image("b")]);
  });

  it("fails when a category is empty even if the other section has images", () => {
    expect(() =>
      combineSectionSamples([
        { name: "Spotlight", samples: ["a", "b", "c", "d", "e"].map(image) },
        { name: "Two on the Aisle", samples: [] }
      ])
    ).toThrow("Two on the Aisle returned no usable images");
  });

  it("fails when a section has posts but none has a usable image", () => {
    expect(() =>
      combineSectionSamples([
        { name: "Spotlight", samples: [{ title: "x", url: undefined }] },
        { name: "Two on the Aisle", samples: [image("a")] }
      ])
    ).toThrow("Spotlight returned no usable images");
  });
});
