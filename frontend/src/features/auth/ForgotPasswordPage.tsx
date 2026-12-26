import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuthStore } from '@/stores/useAuthStore'

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
})

type ForgotValues = z.infer<typeof forgotSchema>

export function ForgotPasswordPage() {
  const { sendPasswordReset, isLoading } = useAuthStore()
  const [sentTo, setSentTo] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
  })

  const onSubmit = async (values: ForgotValues) => {
    try {
      await sendPasswordReset(values.email)
      setSentTo(values.email)
      toast.success('Password reset instructions sent')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to send reset email')
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-background px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <WarriorLogo />
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md mx-auto my-8">
        <Card className="border-border/80 shadow-sm">
          <CardHeader className="space-y-1.5">
            <CardTitle className="text-xl font-semibold tracking-tight">Reset password</CardTitle>
            <CardDescription>
              Enter your staff email address to receive a password recovery link.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {sentTo ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Reset email dispatched</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  If an account exists for <span className="font-medium text-foreground">{sentTo}</span>,
                  a recovery link has been sent.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email">Email address</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="admin@warriorfit.gym"
                    {...register('email')}
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive">{errors.email.message}</p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Send reset link
                </Button>
              </form>
            )}

            <Button variant="ghost" asChild className="w-full">
              <Link to="/login">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to sign in
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        WARRIOR FIT &middot; Train. Track. Grow.
      </p>
    </div>
  )
}
