// A window for check.py to read and press. It sits far off every display, never takes focus, has no
// Dock icon, holds only made-up content and quits by itself.
// Run: window [seconds before it quits] [number of rows] [levels of nesting]
#import <Cocoa/Cocoa.h>

@interface OffscreenWindow : NSWindow @end
@implementation OffscreenWindow
- (NSRect)constrainFrameRect:(NSRect)r toScreen:(NSScreen *)s { return r; }  // let it stay off-screen
@end

@interface Nested : NSView @end  // a list, because the driver doesn't count plain groups as levels
@implementation Nested
- (BOOL)isAccessibilityElement { return YES; }
- (NSAccessibilityRole)accessibilityRole { return NSAccessibilityListRole; }
@end

@interface App : NSObject <NSApplicationDelegate>
@property OffscreenWindow *w;
@property NSTextField *status, *bottom, *deepest;
@property int presses, bottoms, deeps;
@end
@implementation App
- (NSTextField *)label:(NSString *)t y:(CGFloat)y in:(NSView *)v {
  NSTextField *f = [NSTextField labelWithString:t]; f.frame = NSMakeRect(20, y, 360, 18); [v addSubview:f]; return f;
}
- (void)button:(NSString *)t y:(CGFloat)y action:(SEL)a in:(NSView *)v {
  NSButton *b = [NSButton buttonWithTitle:t target:self action:a]; b.frame = NSMakeRect(20, y, 200, 20); [v addSubview:b];
}
- (void)press:(id)s { self.status.stringValue = [NSString stringWithFormat:@"Pressed %d", ++_presses]; }
- (void)changeBottom:(id)s { self.bottom.stringValue = [NSString stringWithFormat:@"Bottom %d", ++_bottoms]; }
- (void)changeDeepest:(id)s { self.deepest.stringValue = [NSString stringWithFormat:@"Deepest %d", ++_deeps]; }
- (void)wrong:(id)s { self.status.stringValue = @"Wrong button"; }
- (void)nothing:(id)s {}
- (void)hide:(id)s {
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 5), dispatch_get_main_queue(), ^{ [self.w orderOut:nil]; });
}
- (void)applicationDidFinishLaunching:(NSNotification *)n {
  NSArray<NSString *> *args = NSProcessInfo.processInfo.arguments;
  double life = args[1].doubleValue; int rows = args[2].intValue, levels = args[3].intValue; CGFloat top = rows * 20 + 900;
  self.w = [[OffscreenWindow alloc] initWithContentRect:NSMakeRect(-6000, -6000, 420, top + 40) styleMask:NSWindowStyleMaskTitled
                                                backing:NSBackingStoreBuffered defer:NO];
  self.w.title = @"EvilTwin Check"; self.w.releasedWhenClosed = NO;
  NSView *v = self.w.contentView;
  [self label:@"The quick brown fox 4821" y:top in:v];
  self.status = [self label:@"Pressed 0" y:top - 20 in:v];
  [self button:@"Don't send" y:top - 40 action:@selector(wrong:) in:v];
  [self button:@"Send" y:top - 60 action:@selector(press:) in:v];
  [self button:@"Does nothing" y:top - 80 action:@selector(nothing:) in:v];
  [self button:@"Change the bottom" y:top - 100 action:@selector(changeBottom:) in:v];
  [self button:@"Change the deepest" y:top - 120 action:@selector(changeDeepest:) in:v];
  [self button:@"Hide window" y:top - 140 action:@selector(hide:) in:v];
  NSSecureTextField *p = [[NSSecureTextField alloc] initWithFrame:NSMakeRect(20, top - 170, 200, 24)];
  p.stringValue = @"made-up-password-77"; [v addSubview:p];
  for (int i = 1; i <= rows; i++) [self label:[NSString stringWithFormat:@"Row %d", i] y:top - 180 - i * 20 in:v];
  [self button:@"Bottom button" y:660 action:@selector(changeBottom:) in:v];
  self.bottom = [self label:@"Bottom 0" y:640 in:v];
  NSView *inside = v;
  for (int i = 1; i <= levels; i++) {
    Nested *next = [[Nested alloc] initWithFrame:NSMakeRect(0, 0, 400, 600)]; [inside addSubview:next]; inside = next;
    [self label:[NSString stringWithFormat:@"Level %d", i] y:10 in:inside];
  }
  [self button:@"Deep button" y:40 action:@selector(changeDeepest:) in:inside];
  self.deepest = [self label:@"Deepest 0" y:70 in:inside];
  [self.w orderFrontRegardless];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(life * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ [NSApp terminate:nil]; });
}
@end

int main(void) {
  @autoreleasepool {
    NSApplication *a = NSApplication.sharedApplication; [a setActivationPolicy:NSApplicationActivationPolicyAccessory];
    static App *d; d = [App new]; a.delegate = d; [a run];
  }
}
