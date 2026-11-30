// F01. Planar prototype in millimetres. The nameplate is left smooth for branding.
$fn = 72;
height = 3.6;
hole_diameter = 4.0;

module ribbon(a, b, r1, r2) {
    hull() {
        translate(a) circle(r=r1);
        translate(b) circle(r=r2);
    }
}
module outline() {
    union() {
        // Lower plaque, 55 mm across, rounded for handling.
        hull() for (x=[3.0,52.0], y=[3.0,7.0]) translate([x,y]) circle(r=3.0);
        ribbon([4.5,8.3], [49.8,16.8], 3.5, 2.9);
        ribbon([49.8,16.8], [9.4,24.5], 2.9, 2.8);
        ribbon([9.4,24.5], [45.3,32.5], 2.8, 2.6);
        ribbon([45.3,32.5], [15,39.5], 2.6, 2.4);
        ribbon([15,39.5], [39.7,46.6], 2.4, 2.2);
        ribbon([39.7,46.6], [21.6,51.9], 2.2, 2.0);
        ribbon([21.6,51.9], [30.0,59.8], 2.0, 2.2);
        translate([30.0,61.8]) circle(r=4.2);
    }
}
linear_extrude(height=height)
    difference() {
        outline();
        translate([30.0,61.8]) circle(d=hole_diameter);
    }
