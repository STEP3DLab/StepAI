// One master per pour. Millimetres. The nominal fill plane is 2 mm below the lip.
$fn=64;
inside=[66,72]; wall=2.4; floor_z=2; inside_height=15; radius=4;
module rounded_rectangle(size,r){
    hull() for(x=[-1,1], y=[-1,1])
        translate([x*(size[0]/2-r),y*(size[1]/2-r)]) circle(r=r);
}
difference(){
    linear_extrude(height=floor_z+inside_height)
        rounded_rectangle([inside[0]+2*wall,inside[1]+2*wall],radius+wall);
    translate([0,0,floor_z]) linear_extrude(height=inside_height+1)
        rounded_rectangle(inside,radius);
}
