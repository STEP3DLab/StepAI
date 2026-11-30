// E03. One-sided master. Millimetres, flat back at Z=0, patterned face at Z=6.
$fn=48;
outline=[[14,0],[34,1.5],[49,12],[52,31],[42,48],[24,55],[5,45.5],[0,24],[4,10]];
face=[[15.5,3.8],[32.9,5],[45.2,14.2],[48.6,30.3],[39.5,45],[24,51.5],[8.5,43.4],[3.8,24.6],[7.2,12.2]];
belt_z=[1.5,2.4,1.8,2.7,1.9,2.6,1.8,2.7,1.7];
n=len(outline);
base=[for(p=outline) [p[0],p[1],0]];
belt=[for(i=[0:n-1]) [26+0.98*(outline[i][0]-26),27.5+0.98*(outline[i][1]-27.5),belt_z[i]]];
top=[for(p=face) [p[0],p[1],6]];
function side(a,b)=concat(
    [for(i=[0:n-1]) let(j=(i+1)%n) [a+i,b+i,a+j]],
    [for(i=[0:n-1]) let(j=(i+1)%n) [a+j,b+i,b+j]]);
module crystal(){
    polyhedron(points=concat(base,belt,top),
       faces=concat([[for(i=[0:n-1]) i]],side(0,n),side(n,2*n),
                    [[for(i=[n-1:-1:0]) 2*n+i]]),convexity=4);
}
module goat(){
    translate([7.9,8.0]) import("E03-goat.svg",dpi=96);
}
difference(){
    crystal();
    // A shallow relief with widening steps towards the face for mold release.
    for(step=[0:2])
        translate([0,0,5.28+0.24*step]) linear_extrude(height=1)
            offset(delta=0.075*step) goat();
    // Pilot mark only: drill the ribbon hole in the cured casting.
    translate([24,47.7,5.6]) cylinder(h=0.46,r1=0.12,r2=0.74);
}
