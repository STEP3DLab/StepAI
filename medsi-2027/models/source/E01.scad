// E01. Flat-backed faceted master in millimetres, shown face up.
// Solid drilling land near the tip; the cast is drilled after curing.
outline = [[18,0], [40,28], [24,58], [1.5,35], [0,23]];
ridge = [[19.0,4.0,4.6],[36.0,27.5,5.3],[23.4,54.3,3.4],
         [5.0,34.2,4.3],[3.8,23.5,4.9]];
n=len(outline);
base=[for(p=outline) [p[0],p[1],0]];
vertices=concat(base,ridge,[[20.5,33.0,7]]);
// OpenSCAD expects clockwise face normals when viewed from the outside.
faces=concat([[0,1,2,3,4]],
    [for(i=[0:n-1]) let(j=(i+1)%n) [i,n+i,j]],
    [for(i=[0:n-1]) let(j=(i+1)%n) [j,n+i,n+j]],
    [for(i=[0:n-1]) [n+(i+1)%n,n+i,2*n]]);
polyhedron(points=vertices, faces=faces, convexity=4);
