//! Build options for the embedded ZGC collector. Preserve Stator’s existing allocation and header layout.
pub const leakcheck = false;
pub const pool = false;
pub const plain_malloc = false;
// Stator owns every upper header bit for size and flags; opt into the
// explicit non-generational Perceus embedding contract.
pub const perceus_generations = false;
