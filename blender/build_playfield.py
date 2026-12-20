import bpy, math, json
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parent.parent
layout = json.loads((root / 'assets' / 'playfield-layout.json').read_text())
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for material_block in list(bpy.data.materials):
    if not material_block.users:
        bpy.data.materials.remove(material_block)


def material(name, color, metallic=0, roughness=.32, glow=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    for socket, value in {'Base Color': (*color, 1), 'Metallic': metallic,
                          'Roughness': roughness, 'Emission Color': (*color, 1),
                          'Emission Strength': glow}.items():
        shader.inputs[socket].default_value = value
    return mat


def finish(name, mat, bevel=0, smooth=False):
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new('Edge radius', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 3
        modifier.harden_normals = True
        normals = obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
        normals.keep_sharp = True
    return obj


def box(name, x, z, y, w, d, h, mat, bevel=.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    bpy.context.object.dimensions = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(name, mat, bevel)


def cylinder(name, x, z, y, r, h, mat, bevel=.012, axis='up'):
    rotation = (math.pi / 2, 0, 0) if axis == 'lane' else (0, 0, 0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=h,
                                       location=(x, -z, y), rotation=rotation)
    return finish(name, mat, bevel, True)


def tube(name, points, radius, mat):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, (x, z, y) in zip(spline.points, points):
        point.co = (x, -z, y, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def screw(x, z, y):
    cylinder('Slotted screw', x, z, y, .063, .024, steel, .006)
    box('Screw slot', x, z, y + .012, .076, .014, .003, recess, .001)


frame = material('Amber powder-coated casting', (.54, .22, .024), .34, .31)
trim = material('Satin brass', (.63, .37, .10), .75, .28)
steel = material('Satin stainless steel', (.53, .57, .60), .88, .26)
chrome = material('Polished bumper cap', (.67, .72, .76), .94, .16)
brass = material('Turned brass pin', (.68, .39, .085), .76, .25)
enamel = material('Warm ivory enamel', (.75, .63, .34), .16, .34)
recess = material('Blackened steel', (.024, .018, .014), .50, .39)
rubber = material('Bumper rubber', (.068, .044, .024), .03, .56)
red = material('Red pocket lens', (.51, .029, .011), .24, .26, .42)

box('Cast cabinet', 0, 0, -.37, 6.7, 9.85, .65, frame, .17)
box('Steel tray', 0, 0, -.10, 6.36, 9.53, .19, steel, .08)
box('Ivory playfield', -.38, -.423, .015, 5.25, 8.454, .071, enamel, .035)
for side in (-1, 1):
    box('Cast sidewall', side * 3.12, 0, .19, .29, 9.45, .34, frame, .10)
    box('Brass sidewall lip', side * 2.995, 0, .28, .09, 9.27, .10, trim, .028)
    for z in (-4.39, 0, 4.39):
        screw(side * 3.13, z, .36)
for z in (-4.66, 4.65):
    box('Cast cross member', 0, z, .15, 6.23, .24, .29, frame, .075)
    box('Brass cross member lip', 0, z, .292, 5.98, .074, .047, trim, .02)

box('Recessed launcher bed', 2.62, .04, .013, .70, 9.18, .057, recess, .023)
for x in (2.45, 2.88):
    box('Launcher running rail', x, .01, .051, .045, 9.03, .038, steel, .014)
divider_top, divider_bottom = layout['dividerTop'], layout['dividerBottom']
box('Brass launch lane divider', layout['dividerX'], (divider_top + divider_bottom) / 2,
    .16, .14, divider_bottom - divider_top, .30, trim, .057)
for z in (-2.43, .8, 4.23):
    screw(2.26, z, .326)
turn_radius = layout['turnRadius']
turn_x = layout['laneX'] - turn_radius
turn_z = layout['turnStart']
for name, offset, end_x in [('Outer return rail', .23, layout['turnExitX']),
                            ('Inner return rail', -.23, turn_x)]:
    radius = turn_radius + offset
    points = [(turn_x + radius * math.cos(angle), turn_z - radius * math.sin(angle), .166)
              for angle in (math.pi * i / 48 for i in range(25))]
    if end_x < turn_x:
        points.append((end_x, turn_z - radius, .166))
    tube(name, points, .068, steel)
box('Launcher bearing block', 2.68, 4.49, .126, .53, .18, .25, steel, .024)
rod = cylinder('PlungerHead', 2.68, 3.98, .19, .117, .24, chrome, .014, 'lane')
cylinder('Plunger shaft', 2.68, 4.28, .19, .047, .64, steel, .007, 'lane')
spring = tube('LauncherSpring', [(.116 * math.cos(t * math.tau * 7), -.43 * t,
                                  .116 * math.sin(t * math.tau * 7))
                                 for t in (i / 224 for i in range(225))], .021, steel)
spring.location = (2.68, -4.44, .19)

pins = []
for x, z in [(-2.48, -3.83), (1.65, -3.54)] + [(-2.10 + i * .69, -3.09) for i in range(6)]:
    pins.append([x, z, .195])
    cylinder('Bumper brass seat', x, z, .064, .207, .047, trim)
    cylinder('Bumper rubber ring', x, z, .124, .195, .100, rubber, .016)
    cylinder('Spun steel bumper cup', x, z, .206, .192, .091, steel, .025)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1, location=(x, -z, .245))
    bpy.context.object.scale = (.175, .175, .076)
    finish('Polished bumper dome', chrome, smooth=True)

for row, z in enumerate((-2.53, -1.65, -.92, -.19, .54, 1.27, 2.0)):
    for col in range(10 - row % 2):
        x = -2.60 + col * .475 + (row % 2) * .2375
        pins.append([x, z, .076])
        cylinder('Pin press-fit washer', x, z, .060, .102, .026, steel, .005)
        cylinder('Brass peg', x, z, .13, .076, .14, brass, .019)
        cylinder('Peg face', x, z, .198, .053, .014, trim, .005)

# The gaps above this tray share their pitch and origin with the scoring logic.
pitch = 5.2 / 12
box('Recessed payout tray', -.38, 4.20, -.012, 5.2, .85, .06, recess, .02)
for col in range(12):
    center = -2.98 + (col + .5) * pitch
    ramp = box('Steel pocket ramp', center, 4.10, .018, .34, .60, .049, steel, .016)
    ramp.rotation_euler.x = math.radians(10)
    cylinder('Pocket indicator bezel', center, 3.52, .063, .100, .033, trim, .008)
    cylinder('Pocket indicator lens', center, 3.52, .081, .076, .021, red if col in (4, 5, 6, 7) else recess, .008)
for col in range(13):
    x = -2.98 + col * pitch
    box('Brass payout divider', x, (layout['pocketMouth'] + 4.52) / 2,
        .091, .052, 4.52 - layout['pocketMouth'], .245, trim, .023)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'blender' / 'Lastball.blend'))

# Keep individual parts editable in Blender and batch static meshes in the game.
groups = {}
for obj in list(bpy.context.scene.objects):
    if obj in (rod, spring):
        continue
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    mesh = bpy.context.object
    groups.setdefault(mesh.data.materials[0].name, []).append(mesh)
for name, meshes in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for mesh in meshes:
        mesh.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    bpy.context.object.name = name

bpy.ops.export_scene.gltf(filepath=str(root / 'public' / 'playfield.glb'), export_format='GLB', export_apply=True)
(root / 'assets' / 'pins.json').write_text(json.dumps(pins), encoding='utf-8')
