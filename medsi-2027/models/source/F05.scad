// F05. Arch, goat and hanging eye are printed as one part, in millimetres.
height = 3.2;
$fn = 64;
linear_extrude(height=height)
    difference() {
        import("F05-profile.svg", dpi=96);
        translate([27.5,57.9]) circle(d=3.8);
        // Rounded, printable eye opening behind the muzzle.
        hull() {
            translate([37.35,41.65]) circle(d=1.05);
            translate([38.28,41.60]) circle(d=0.82);
        }
    }
